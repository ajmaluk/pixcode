# PixCode Memory Design v4

## 1. Document positioning

This article defines the target behavior of PixCode CLI Memory, and the acceptance object is Anthropic Messages request (including
`mid-conversation-system-2026-04-07` branch) Memory contents in the final provider request.

Project Memory retrieval has two mutually exclusive behaviors: `default-index` and `semantic-recall`. There are three branch boundaries:
Main pointer, AutoMem index filtering, Selector startup. PixCode retains two mutually exclusive behaviors and uses Core internal unique constants
`PROJECT_MEMORY_SEMANTIC_RECALL_ENABLED=false` selects the current default branch; does not expose user configuration and runtime
preference, protocol field, or test setter.

The acceptance surface is the final provider request body issued by the adapter, not the Context builder or Runtime
message history or other intermediate objects.

The priority of behavior and acceptance facts is fixed as: this spec → semantic fixture → production generator/adapter/E2E evidence.
Historical plans, old captures, test implementations, and intermediate Context objects cannot cover the first two items in reverse; when conflicts are found, low-priority evidence must be corrected first, and two sets of active contracts cannot be retained at the same time.

This time it is a complete replacement of the existing MVP active path. The following old mechanism exits the active path:

- `memory_summary.md`
- `topics/`
- Keyword relevance scoring
- "Remember/Forget" regular
- Runtime directly generates ad hoc note, rollout summary and topic
- `memory.autoConsolidate`, `memory.summaryMaxBytes`, overridable `memory.rootDir`

Old files will not be migrated, deleted, or double-read.

## 2. Goals and Boundaries

Memory contains five capabilities:

1. Main Agent’s persistent Memory file protocol and provider-visible system section.
2. Default index or Semantic Recall selected by internal global constant mutual exclusion; default index is currently selected.
3. Background Extraction after successful Main turn.
4. Dream consolidation handler and `memory_update`; the current product link is not automatically triggered.
5. Custom agent’s `user | project | local` persistent Memory.

The authority of Project Memory files and background running state still belongs to CLI storage / Runtime. Desktop Main, Host Process,
Renderer, mobile remote relay does not copy or persist Memory files, Recall state, Extraction cursor or
Dream lock. Desktop/Host holds the app-global switch and passes the existing
`session/requestRuntimePreferences` sends a boolean value under the root Runtime creation boundary; not in the Agent protocol
Pass Memory body or background state.

Desktop Settings reads the Project under the current local profile on demand through the existing Memory service of the local Host.
Memory directory, returns a read-only catalog or single file snapshot to the Renderer. Web Remote / Mobile does not call this
catalog. Host and Renderer only hold this data temporarily during a view and do not become a new source of truth and are not initiated
Agent Runtime, modify Memory files or initiate model requests.

The division of labor between Memory and compact is fixed: compact maintains the continuity of the current session; Memory saves across sessions
Reusable facts. When the Semantic Recall branch is enabled, compact and resume only reset their session-local state.
Not written directly to Memory.

## 3. Configuration, scope and directory

### 3.1 User configuration

Public configuration only retains:

```json
{
  "features": {
    "memory": true
  },
  "memory": {
    "use": true
  }
}
```

- `features.memory=false`: Turn off Memory completely.
- `memory.use=false`: Do not create or read project Memory, do not inject Memory prompt, do not run Recall,
  Extraction or Dream.

`features.memory` and `use` default to `true`. Memory is only enabled and disabled, and is not provided
read-only/writable capability, does not provide legacy configuration aliases, nor provides custom save paths.

`-p` / `--prompt` The non-interactive `runPrompt` shared with `--target` is fixedly injected internally when creating the Runtime
`memory.extractionEnabled=false`. This field is not a user configuration, CLI flag, environment variable, runtime preference, or
Protocol field; handled as enabled by default, so TUI, app-server, Desktop/Host behavior is unchanged. `false` only closes successfully
Automatic Background Extraction after Main turn; Main Memory prompt, `MEMORY.md`, Selector/Recall, Dream
The handler, custom-agent memory and session persistence all maintain the original behavior, and no remote rollout gate is provided.

Desktop/Web Settings also provides a device-level `memoryEnabled` switch, which defaults to `false`. it is
Existing CLI Memory configuration outer kill switch:

```text
Settings write memoryEnabled
          |
          +-- Existing Runtime ----------------------------> Keep the value when created
          |
          +-- New root Session / real cold resume
                         |
                         v
          session/requestRuntimePreferences
                         |
                         v
              Freeze during Runtime materialization
                         |
          +--------------+----------------+
          |                               |
       false                           true
          |                               |
  Force Memory disabled to continue to obey features.memory/use
```

- `memoryEnabled` of session records is transparently transmitted through the optional boolean fields of V4 command ACK and live telemetry fact.
  App uses it to fill `memory_enabled` (`"1"`/`"0"`) of `send_btn`, `message_completion`, `agent_step`;
  If the old sender is missing a field, leave it blank and the switch will not be inferred to be closed. This value does not represent actual memory reading and writing. The background child inherits the source session.
  Does not change switch priorities or continuous/replayable acquisition boundaries.
- The switch is only read once during root Runtime materialization; the switch is not hot updated after the Session is created.
  Runtime is not rebuilt.
- Off by default when `memoryEnabled` is missing for new installations or existing `setting.json`; explicit if persisted
  `true` / `false` will continue to be retained and will not be migrated in one go.
- Create a new root Session and the real cold resume after application restart reads the latest value. fork,
  Selection side chat and subagent inherit the frozen value of the parent Runtime and no longer read Settings.
- The local workspace and R3 remote workspace respectively read their own SettingService from the Host;
  Desktop memory page can select the device, modify the remote switch through source-settings, and do not synchronize the local value.
  relay/main does not save a copy. See `docs/remote/memory-settings.md`.
- When `memoryEnabled=false`, the runtime does not create project/custom Memory root and does not inject it
  Main/custom Memory prompt, does not run Recall, Extraction or Dream, nor does it generate any
  Memory-specific model request.
- `memoryEnabled=true` does not override `features.memory=false` or `memory.use=false`. any of the three
  Closing it will invalidate Memory.
- The protocol result field is `memoryEnabled: boolean`. when the new field is not returned by the old responder
  Resolves as the current product default of `false`; explicit non-boolean values ​​are still considered invalid responses.
- Settings provides an independent Memory module. The usage prompt of ordinary auxiliary text semantics is permanently displayed under the switch description and is not based on
  The switch state is hidden. The Chinese copy is: "Usage Tip: After turning on Memory, the system may initiate additional model requests.
  Retrieve and recall long-term memory, thereby increasing Token usage and usage costs. ” Visually consistent with other setup instructions, using existing
  `text-foreground-subtle` semantic color, no new color token or prompt component is added.
- When the switch is turned off, the Project Memory catalog is not read and only the activation prompt is displayed; after the switch is turned on, existing local files can be viewed immediately
  Memory, but this does not change the frozen Runtime switch value of the current Session.

### 3.2 Project Memory root

```text
<cli-storage-root>/memories/projects/<workspace-key>/memory/
  MEMORY.md
  <fact-name>.md
```

The isolation key is fixed to:

```text
workspaceKeySource = workspaceIdentity?.trim() || normalizedWorkspacePath
```

- Explicit `workspaceIdentity` is an opaque identity. It only participates in stable hashing after trimming and cannot be resolved by local paths.
- When there is no identity, `workspacePath` is first parsed into the platform normalized absolute path; before Windows participates in hashing
  Convert to lower case.
- project key reuses existing "basename slug + first 16 bits of SHA-256" format; slug comes from normalized local
  basename. The semantically neutral `project` slug is used when an explicit identity does not have a trusted basename.
- New last level `memory/` to isolate old MVP files; Recall does not read old data in the parent directory.
- After the session is initialized, the project root is calculated with a stable `workspaceRoot`; Bash `cd` only changes the execution cwd, but cannot
  Cause prompt, permission, Extraction or Dream to switch to another Memory root.
- resume must first restore persisted `taskType` and `workspaceIdentity`, and then calculate the Memory root; currently
  The `workspacePath` of request is still used for file execution and cannot be replaced by identity.
- Main, foreground permission, Extraction and Dream only pass the same enabled-root helper
  Get root; this helper is not responsible for permissions, directory creation, or file formatting.
- Root's first directory creation is best-effort: only debug logs are recorded when mkdir fails, and Main/custom prompt is still pressed
  canonical root injection, real Write/Edit continues to return original file errors. It is not allowed to add retry, backup directory,
  health state or recovery tasks.

Main-equivalent task type is only:

- `interactive`
- `fork`
- `selection_side_chat`
- `workflow_parent`

When the caller does not provide a `taskType`, it is processed as `interactive`; this is compatible with the existing default Main session semantics.
Does not extend new task types.

`workflow_child`, `subagent_child`, `nested_workflow_child` do not get project Memory prompt,
Recall, Extraction, Dream, or project Memory permissions. Declare custom-agent Memory
`subagent_child` only accesses its own custom root.

### 3.3 Settings Project Memory viewer

The Memory switch in Settings is displayed on both Desktop and Web Remote / Mobile; Project Memory viewer
Only displayed on Desktop local Host. Web Remote/Mobile does not read the catalog and prompts the user to go to the viewer position.
View on local desktop:

```text
Desktop local Host -> Memory switch + local Project Memory viewer
Web Remote / Mobile -> Memory switch + local desktop viewing prompts
                                      `-Do not call catalog service
```

The data range of the local viewer is fixed to the current local app profile:

```text
<data-root>/cli/memories/projects/<project-key>/memory/
  MEMORY.md
  <fact-name>.md
```

- Does not aggregate remote hosts such as SSH, WSL, Docker, etc., does not read custom-agent Memory, and does not discover project-level external
  `storage.dir`.
- The entire Memory viewer in Desktop Settings is fixed to use local Base Host services; even if the currently active
  SSH, WSL or Docker workspace, local images in Markdown are only read through the local FileService and will not
  Route to the remote host. HTTP(S) images continue to use the browser loading behavior of the existing Markdown renderer.
- workspace catalog only scans the first-level project directory and the first-level ordinary files under `memory/`; it does not follow the directory or
  File symlink. Only exact `MEMORY.md` and strictly lowercase `.md` fact files are accepted. Empty workspaces are not displayed.
- The basename of the project directory is the opaque workspace id; the display name is only derived from the existing slug and has a hash suffix.
  No new workspace inventory, mapping database, or metadata files are added.
- catalog only returns the file name, type, size and modification time; the text is only read on demand after the user selects the file and remains original
  Markdown and frontmatter are unchanged. The upper limit for single file preview is 5 MiB (5 × 1024 × 1024 bytes); the upper limit is exceeded
  Refuse to read and display the localized preview upper limit prompt in the text area without truncating or returning part of the content.
- Text reading must be done through a read-only stable handle within a single call, and the path containment and file identity are rechecked after opening;
  Does not take ownership of files, does not lock, and does not block atomic updates of Main, Extraction, or Dream. Concurrent updates succeed first,
  Preview currently only allows returning the full snapshot before the update or a "file has changed" error, the handle is always closed at the end of the call. File has changed
  Using stable error codes, the Renderer displays localized hints and allows the user to reopen or refresh the file list.
- Renderer first displays the project list, and then the user explicitly enters a project to view all the Memory in the project catalog.
  Finally, open a single Markdown text as needed. Project list items use the Folder icon. The first row displays the project name, and the second row displays the
  Localized "memory count · update time"; count includes `MEMORY.md` and all fact files. `MEMORY.md` and the fact file
  They are all horizontal options within the project; only the memory quantity is displayed under the second-level project title, and the save directory is not displayed. Lack
  `MEMORY.md` displays other fact files directly without generating virtual parent nodes.
- Settings module title press locale Shown as `Memory` / `memory`;The switch in the module is named
  `Workspace Memory` / `workspace memory`, the description only states that press workspace Save, reuse and validate boundaries.
- The viewer uses the three-level navigation of "Project List → All Projects Memory → Single Text". Open viewer without implicit entry
  Recent items; clicking on an item only switches to the file list and does not read the text. Project and file lines use native buttons, long names are in line
  Truncate and display the complete content through the in-app Tooltip; the main text continues to reuse the existing Markdown renderer.
- The item Memory list provides the operation of returning the item list, and the text provides the operation of returning the item Memory list; the text is not retained when returning.
  choose. Desktop maintains the same information level as the mobile phone width, only adjusts the layout density, and does not switch to another set of component semantics.
- When Memory is turned on in Desktop and the viewer is actually displayed, the viewer fills up the remaining space of the Settings page and hides the outer layer.
  Overflow; the file tree and text preview scroll independently, preventing the entire Settings page from scrolling with long files or a large number of fact files.
  Memory is turned off and the local viewing prompt of Web Remote/Mobile continues to use the normal page scrolling of Settings.
- The total number of project memories is displayed in the current language; English is used `1 memory` / `N memories`, Chinese remains `N memory`.
- viewer is read-only and does not provide editing, deletion, project/file/text search or export. Desktop and there is a returnable Workspace
  Shell, the project list line provides two entries: "Open Memory" and "Open File Tree": "Open Memory" enters the existing project
  Memory list; "Open file tree" is only clicked by the local Base Host according to the verified opaque workspace id after the user clicks
  Parse `<data-root>/cli/memories/projects/<project-key>/memory/`, and then reuse the Markdown local directory link
  The `stat -> temporary external WorkspaceFileTree` link opens the Memory directory. Renderer does not splice data by itself
  root, directory parsing does not create the directory, does not read the text, does not start the runtime; Web Remote/Mobile and no Workspace Shell
  The independent Settings does not display this entry.
- viewer only supports explicit refresh and does not increase
  watcher, polling, cache service, retry or fallback. Refresh only retains the hierarchy if the current project and file still exist;
  If the file still exists, the text will be read again. When the project or file disappears, it will fall back to the nearest effective parent level, and a replacement will not be automatically selected.
- Web Remote / Mobile only retains the existing Memory switch and session-scoped effective semantics; does not display workspace
  The catalog, file tree or text does not call the catalog service, nor does it proxy or aggregate the memory of the remote host.
- `workspaceId` and `fileName` as basename check, reject absolute path, path separator and traversal; root directory
  There is no equivalent to an empty catalog. When the workspace Memory directory or a single file disappears concurrently during catalog scanning, it is considered
  It does not belong to this read-only snapshot and is skipped; other I/O errors are directly projected to the UI.
- When the file disappears concurrently after the user selects the file, the text area displays the localized "File has been deleted" status; the catalog,
  The read is not retried, and other read errors are not rewritten to delete status.

## 4. Project Memory file protocol

The Main Agent's Memory system section always exists when Memory is enabled and `use=true` is used, even if the directory is empty.
The directory, save rules, read rules, type descriptions and hygiene copy must be consistent with the frozen provider-visible
fixtures are consistent; only root allows dynamic changes. description example uses commas to connect the purpose description;
The four types are defined with colons. Check existing facts before saving, update facts, and verify citations before using recalled content,
Express each in independent sentences. Main system prompt is independent of background Extraction or Custom Agent.
Memory instruction; see below for the branching rules of index/recall.

Each fact is written to a separate lowercase `.md` file at the top level of the project Memory root. Use 3–4 descriptive words for file names,
Without type prefix. A file only saves one fact; when an existing file covers the same fact, update the file directly, causing an error or failure.
The facts can be deleted without creating another file for the historical version.

Fact file format:

```yaml
---
name: concise-memory-name
description: one-line recall description
metadata:
  node_type: memory
  type: user
  originSessionId: sess_0123456789abcdef
---
One durable fact.
```

`metadata.type` only accepts:

| type        | content                                                                             |
| ----------- | -------------------------------------------------------------------------------- |
| `user` | User role, knowledge background, responsibilities, goals or stable preferences.                                       |
| `feedback` | A reusable collaboration method for user confirmation or correction. The text contains `Why:` and `How to apply:`.             |
| `project` | A project reason, constraint, or decision that cannot be deduced from the current code alone. The text contains `Why:` and `How to apply:`. |
| `reference` | A pointer to an external resource where should be queried in the future.                                                 |

`metadata.node_type` is fixed to `memory`. `metadata.originSessionId` records the runtime when this fact was first written
session ID, which is not generated by the model: Write/Edit shared by Foreground, Extraction, Dream and Custom Agent
The write boundary only triggers frontmatter serialization once when `originSessionId` is missing and fills it in at the same time.
`node_type: memory` and the current session ID. When there is already a non-empty `originSessionId`, the original text of the file is directly retained instead of being separated.
Normalize `node_type` or YAML typesetting. Old files are not migrated in batches; subsequent Write/Edit will only complete them when origin is missing.
these two fields. Recall does not read or index these metadata fields. `MEMORY.md` does not have frontmatter and therefore will not be
Make up for it.

`name` uses a short kebab-case slug; the body can be related to other facts using `[[other-memory-name]]`. Associated target temporarily
It is not an error if it does not exist, and no reference validator is added for this.

`MEMORY.md` is a short index without fact frontmatter. The Main Agent presses the default branch copy every time it writes the fact file.
Sync a row `- [Title](file.md) — hook` pointer;Dream Responsible for subsequent organization and pruning of the index.Recall always
Exclude files with basename exactly equal to `MEMORY.md`.

The `default-index` branch reads `<project-memory-root>/MEMORY.md` once when the Main session is initialized, and matches it with
AGENTS instructions share the existing request user context injection link. Non-null index in final Messages
The following provider-visible structure is used in the announcement group (`context_prefix`) starting with request; `<MEMORY_ROOT>` is the only
Allow normalized dynamic values. `context_prefix` is rendered once as long as there is any non-empty instruction source.
Command preamble; does not add field titles. Therefore, non-empty `MEMORY.md` itself will also generate the preamble,
AGENTS.md is not required to be present at the same time:

```text
Codebase and user instructions are shown below. Be sure to adhere to these instructions. IMPORTANT: These instructions OVERRIDE any default behavior and you MUST follow them exactly as written.

Contents of <MEMORY_ROOT>/MEMORY.md (user's auto-memory, persists across conversations):

<index content>
```

- When the file does not exist, is unreadable, is empty, or is empty after trimming, the instruction source will not be added; Main `# Memory`
  The system section is still injected normally.
- The content first removes the YAML frontmatter at the beginning of the file, and then removes the top-level HTML comment recognized by the Markdown lexer.
  token; non-HTML token content such as code blocks and inline comments within paragraphs remain intact. subsequently trim, and limit to the previous
  200 lines or 25,000 JavaScript characters. Reuse the same truncation of Custom Agent `MEMORY.md` when the limit is exceeded
  Helper and precise warning, without adding a second set of formats or fallbacks.
- After the initial read is successful, the existing `readFileState` is written synchronously: the original text of the disk, the complete read range and the file revision are saved;
  If the provider-visible processing result is different from the original text on disk, it is marked as partial. This way the complete, unprocessed index can be directly
  Write/Edit; indexes that are frontmatter/commented, trimmed or truncated continue to follow the existing read-before-write, and must first
  Read and then modify. No new file states, permissions, or automatic repair mechanisms are added here.
- cold resume first rebuilds `readFileState` from the persistence tool metadata of the active branch, and then initializes the session.
  context and read `MEMORY.md`. Therefore, the current disk index only reads and writes the state once, and overwrites the history tool in the same path.
  state; subsequent historical hydration must not clear the just-loaded AutoMem read-state.
- Reading only occurs at the session context initialization boundary; subsequent continuations, model switches, or
  Settings hot swap is not reread. Create a new session and real cold resume to re-read the current index.
- Reading failure will not be retried, the backup directory will not be switched, and it will not affect the subsequent actual Write/Edit return of the original file error.
- `semantic-recall` branch skips this AutoMem source before any `MEMORY.md` file I/O, nor does this file
  seed `readFileState`. It only consumes fact files via the Selector/Recall in Section 5.

Except for filling in the writing boundary of `metadata.node_type` when `metadata.originSessionId` is missing, the saving rules only pass
prompt constraint; Runtime does not increase
Post-write schema validator, auto-repair, secret/PII scan or prompt-injection classifier.

### Index truncation tips

Index cleaning and the 200-row/25,000-character limit remain unchanged. When the upper limit is exceeded, the warning description is omitted
The number of lines, the starting line number, and a preview of the line's maximum 80 characters; Truncate within the first line indicates the number of characters remaining in the first line.
When the preview exceeds 80 characters, take the first 79 UTF-16 code elements (without cutting off the surrogate pair), break and remove them at the last blank space
Trailing blanks before the breakpoint; when the content before the breakpoint does not exceed 40 characters or has no blanks, the first 79 code elements are used to remove the trailing blanks;
Add `…` at the end.
Memory rules are still in system, index text and instruction files remain in `context_prefix`, which are no longer
Mix in a date, a general context intro, or an automatic appender. `context_prefix` is a dynamic announcement and will not be rewritten after it is sent:
Read the file when the runtime starts and at the end of each compaction; append an incremental announcement at the end when the content changes
(See `loop/meta-user-context.md`).

### 4.1 Foreground tool permissions

Memory special permissions take effect after there is a global tool, path and explicit deny/ask judgment:

- Only Main-equivalent runtime or children declaring custom Memory scope can obtain corresponding root permissions.
- Only lowercase `.md` Write/Edit within the root and excluding existing sensitive path segments is automatically allowed.
- Permission order: explicit tool/path deny/ask takes precedence; qualified Memory writes precede generic
  plan-mode non-read-only block, so Plan mode can still write to project Memory.
- Paths outside root, non-lowercase `.md`, sensitive paths and other tools continue to follow the original permission policy.
- Bash maintains the original global permission semantics of foreground; Memory does not add shell parser, virtual read-only mount or rollback.
- No new Read tool or Read special authorization is added for Memory. If the existing runtime was originally registered for Read, it will still be executed with the original permissions.
- When `PermissionRequest` hook returns `updatedInput`, first complete the existing input normalization and schema verification, and then
  The final permission check is re-executed on the modified input; the Memory judgment before modification must not be used or re-run.
  `PreToolUse` or `PermissionRequest` hook. After modification, the protected ask is still hit (currently project ask or
  Memory target ask) input into the existing permission broker.

## 5. Project Memory Retrieval double branch

`PROJECT_MEMORY_SEMANTIC_RECALL_ENABLED` is the only primitive boolean and is currently constant `false`. it's only in
Mapping as a semantic branch in `project-memory-retrieval-branch.ts`; Prompt, index loader and Selector
Lifecycle can only consume mapped branches and cannot interpret boolean separately again.

| branch | Main pointer | Load `MEMORY.md` | Selector | `relevant_memory` |
| ----------------------- | ------------ | ---------------- | -------- | ----------------- |
| `default-index` (current) | yes | yes | no | no |
| `semantic-recall` | no | no | yes | yes |

The two branches are strictly mutually exclusive: there must be no mixed state of pointer/index and Selector/Recall entering the same Main session at the same time.
Switching only changes Core internal constants and does not add Settings, configuration schema, runtime preference, protocol fields, environment variables or
Test setters. Extraction, Dream handler, foreground writing, Custom Agent Memory and app-global
The Memory master switch remains unchanged in both retrieval branches.

The following 5.1-5.4 describe the freezing behavior of the `semantic-recall` branch; the implementation retains and continues to accept focused tests, currently
The `default-index` active path does not perform these provider requests.

### 5.1 Manifest

The Recall state of each session is only saved in memory. First qualified query:

1. Recursively scan strictly lowercase `.md` from the project Memory root.
2. Exclude basename to be exactly `MEMORY.md`.
3. Does not follow directory symlink; ordinary file symlink follows Node file reading behavior.
4. Read only the first 30 rows of each candidate.
5. Ordinary Markdown without frontmatter and Markdown with YAML frontmatter parsing failure are treated as without
   Metadata candidates enter the manifest; no additional fixes or covert parsing are added.
6. Sort by mtime in descending order, retaining up to 200 files.

Non-empty manifest and selector conversation are sticky to the current session; if the scan result is empty, it will not be cached next time.
Qualified query rescan. No manifest service, persistent cache, or filesystem observer may be added.

### 5.2 Selector request

query uses the latest non-meta user message. Messages explicitly marked as `real_user` are subject to metadata, even if
Text starting with the literal `<system-reminder>` is also not meta; only old history that lacks metadata inherits the existing text
Marker recognition. First select the latest non-meta user message, and then check whether its query is qualified, not because it is empty or has only one word.
And fallback to earlier messages. Recall is not started when trim is empty or does not contain any whitespace characters.

Selector uses Lite model role, `max_tokens=256`, frozen system prompt, manifest conversation,
cache-control and the following structured output:

```json
{
  "type": "object",
  "properties": {
    "selected_memories": {
      "type": "array",
      "items": { "type": "string" }
    },
    "selected_knowledge_ids": {
      "type": "array",
      "items": { "type": "string" }
    }
  },
  "required": ["selected_memories"],
  "additionalProperties": false
}
```

PixCode does not have a knowledge-index producer this round; the optional fields only maintain the provider contract, and the return value does not generate additional
ability. Refresh runtime headers before each real provider attempt. error, abort, non-text, invalid JSON or
If the schema does not match, an empty selection will be generated; there will be no retries, no Memory-local timeout, and no keyword fallback.

### 5.3 Reading and Injection

Selector result processing order is fixed:

1. Preserve model return order and duplicates.
2. Filter files that do not exist in the manifest.
3. Use the read-state snapshot before consumption starts to filter the paths that have been read by the tool or recalled.
4. Cut out the first 5 items.

Therefore, duplicate selections in the same result batch can be retained, and subsequent Recall will only consider these paths as read.
The read failure occurs after truncation of item 5, without backfilling item 6. If all paths in the sticky manifest have been recalled,
Then the selector request will no longer be sent; the path that has only been read but not yet recalled will not trigger the short circuit before this request.

When reading the text:

- Keep the frontmatter and body text as they are.
- Remove the BOM at the beginning of the file and normalize CRLF to LF.
- Keep at most the first 200 complete logical lines or the first 4096 normalized UTF-8 bytes.
- The byte reason takes precedence when both limits are triggered simultaneously; only complete rows are retained and the frozen exact truncation suffix is ​​appended.
- The number of stale days is calculated according to `floor((now - mtime) / 24h)`; a frozen warning is only added when the number of days is greater than 1,
  So the first prompt occurs after 48 hours and displays `2 days`.

The same consumption boundary writes the surviving memories to existing memories before they are eventually injected into `relevant_memory`
`readFileState`: `content` uses the actual injected content (including truncated suffix), `timestamp/mtimeMs` uses
manifest mtime, `offset` is `undefined`, and truncated content sets `limit=actual retained lines` while maintaining
`isPartialView=false`. PixCode carries both the `sizeBytes` required for existing Write/Edit freshness and the available
`revisionId`; does not forge Read tool events, `sourceTool` or extra attachments. prefetch stage and be finalized
Filtered candidates shall not be written to read-state.

The selected content is aggregated into an existing `relevant_memory` attachment, ultimately via a mid-conversation
system block injection. Fixed prefix only appears once; cumulative recalled content by JavaScript string length
Count, including body truncation suffix, but not header, stale warning, or attachment wrapper. meet or exceed
No new Recall will be started after 61,440 characters; the current batch can exceed the upper limit as a whole and will not be truncated twice based on the remaining characters.

### 5.4 Asynchronous timing

```text
user turn
  |
  +---- first Main request ------------------------------+
  |                                                      |
  `---- Recall selector prefetch (same abort, cannot block) |
                                                         v
                                              assistant tool_use
                                                         |
                                            Complete and real tool-result batch
                                                         |
                                      queued input/runtime command drain first
                                                         |
                            selector settled? consume once: This batch does not wait
                                                         |
                                           relevant_memory MCS
                                                         |
                                                Next model request
```

- When there is no subsequent complete and real tool-result batch, prefetch is not consumed.
- There is no waiting when the selector is not completed; the completion result is only consumed at the boundary that meets the conditions in the future.
- The same model retry will not be consumed repeatedly.
- compact and resume clear manifest conversation, prefetch, recalled path and character count.

## 6. Background Extraction

Extraction only works if `memory.extractionEnabled !== false`, successful, without child `agentId`
Main-equivalent turn after fire-and-forget. The default foreground reply does not wait for it.

Remote workspaces such as SSH/WSL/Docker are also extracted. The remote CLI runs on the remote machine and executes agent loop
On one side, it is not a thin client that only does display and forwarding; Extraction and Main turn share the Runtime model,
fileSystemPort and sessionStore, the results are written to the remote Project Memory root. Whether to run is determined only by the device's
`memoryEnabled` depends on the conditions above, see `docs/remote/memory-settings.md`.

The default headless gate must be earlier than enabled-root parsing and snapshot acquisition:

```text
-p / --prompt ─┐
--target ─────┴─> runPrompt
                    |
                    `-- memory.extractionEnabled=false
                                  |
                    successful Main turn
                                  |
                    scheduleProjectMemoryExtraction
                                  `-- return before root/snapshot/provider/file work

TUI/app-server ──────> extractionEnabled is not set (handled as enabled)
```

Therefore, a headless Main provider request that does not specify `--memory-bench` still retains the Memory contents of the current active retrieval branch, but after the turn is completed
Do not read Extraction snapshot, create scheduler, initiate Extraction provider request, advance Extraction
cursor or modify the Project Memory file. headless exits and continues reuse normally. `app.close()` cancels the semantics and does not increase the time before the process exits.
Wait for the dedicated drain of background Extraction; there is no Extraction work to be closed under the correct path.

headless E2E freezes this boundary by request class: exactly one Main, zero Extraction. Selector of `semantic-recall`
Prefetch is still allowed to start, but the prefetch that has not been consumed when the direct answer is completed will be canceled by turn lifecycle, so this scenario does not start.
Whether the Selector reaches the provider is deduced from the Extraction gate; the Selector's precise provider contract is determined by the determinism of MEM07
The tool-continuation scenario is responsible for this.

**CLI Memory benchmark wait boundary**

`pixcode -p "remember this agreement" --memory-bench` Explicitly for this time Runtime Turn on automatic Extraction, and before exiting normally
Wait for all scheduled running/latest-pending jobs to finish. The first version only accepts `-p/--prompt`, and does not accept standalone use or
`--target`, TUI or app-server/agent-server. flag is not persistent and does not override `memory.enabled/use`;
When Memory is not enabled, an error is reported before submitting the main request to avoid running without fetching from being mistaken as the benchmark has been completed.

```text
-p --memory-bench → extractionEnabled=true → Check for valid Project Memory configuration
  → submitPrompt → successful Main turn → original scheduler scheduling
  → drainMemoryExtractions(null) → Output final text/JSON/result → app.close() → Exit
Waiting period SIGINT/SIGTERM → original shutdown handler → abort Extraction → bounded cleanup → signal exit code
```

The CLI holds the waiting policy for this call, and the Core scheduler is still the sole owner of the running/pending/cursor.
`isProjectMemoryEnabled()` read-only reuses the Runtime's effective root determination, the CLI does not copy configuration parsing or read settings.
Runtime's `drainMemoryExtractions(timeoutMs)` keeps the default 60 seconds bounded behavior; explicit `null` means not set
drain deadline, wait for the scheduler to clear naturally. bench waits outside of `app.close()` and its 6 second cleanup deadline,
You must not `beginShutdown()` or dismiss signal handlers beforehand; cancellation can still interrupt waiting models or tools and trigger cleanup.

Waiting indicates that the work has ended and there is no guarantee that the write will occur or that the fetch will be successful. Original eligibility, direct-write skip, 5-turn upper limit,
The error/abort cursor rules are maintained; provider/tool ​​failures are still recorded according to the existing background Extraction log, and no result fields are added or
Change the successful exit code of the main request. The main event of `stream-json` is output in real time, and the final `result` is output after drain.
If the main request fails, it will go directly to the original cleanup path. resume/continue only reuses the existing session history and does not save the bench flag.

Ordinary `-p`, `--target`, TUI, Desktop/app-server and mobile phone remote control all maintain the original behavior; do not modify the shared session close
of cancel-before-drain order, workspace identity, desktop-continuous, or web-remote-replayable boundaries.

Verification: CLI parameter/config/output/signal single tests; Core no deadline drain, pending and cancellation tests; real CLI subprocess
Cooperate with the controlled provider to prove that the main request has been completed and the process is still alive when the Extraction response is blocked. It will exit after releasing the response and placing it on the disk.
At the same time, it overrides the default headless without Extraction, the pre-failure of Memory close, and the session close cancellation regression.

```text
successful Main turn
  |
  v
running is empty ------------------------> execute immediately
running is not empty ---------------------> overwrites latest pending
                                          |
                          current completed ----+
                                          v
                                   Only run the latest pending
```

There is only one running slot and one latest-pending slot; no FIFO, job table, or persistent task recovery is established.
The scheduling boundary of successful Main turn immediately freezes the same logical snapshot: provider entries for background model requests,
Durable messages are used for eligibility, message count, and cursor. message count only counts conversation messages: hidden reminder records (`isHiddenReminderMessage`, see meta-user-context.md) are not counted, interrupt markers are counted. Since PixCode provider entries do not carry
Durable UUID, when scheduling, immediately initiate reading of messages and branch metadata at that time, and use the existing active-branch
The selector forms a durable representation; then press the successful-turn boundary to truncate it. scheduler only receives the started
snapshot promise, does not save the factory of SessionStore to be read in the future.

The SessionStore or current revert must not be re-queried when pending/running is actually consumed. Rewind occurs after scheduling and is not cancelled.
The frozen Extraction is not overwritten; the new successful turn after Rewind freezes its own new active snapshot.
Missing boundary belongs to snapshot acquisition error: no model request, no cursor advancement, no retry. No increase allowed
branch generation, Rewind cancellation, or persistent snapshot.

The Extraction cursor is an in-memory durable history message UUID:

- When project Memory Write/Edit appears in this section of history, the model is skipped and the cursor is advanced; it does not depend on tool result.
  Whether it is successful or not, the target file is not required to end with `.md`.
- Skip and advance the cursor when there is no independent, non-meta, user text block of at least 3 words; in the array
  Text blocks are judged separately and cannot be spliced ​​first.
- When the cursor is lost, prose checks to scan back the complete history; direct-write checks not to recalculate the history before the cursor.
- success, no-op, and skip above advance the cursor; error or abort do not advance.

Extraction request inherits the complete Main context and the current real tool catalog, and appends the frozen extraction
prompt. Standalone executor clone Main's current read-file state, but does not share the mutable Map. provider-visible
tools are not pruned by restricted execution policies. The tool is judged according to the following narrow strategy before execution:

- First search the tool in the current provider tool catalog; unregistered tools (including empty names) are returned using the original call id
  `<tool_use_error>Error: No such tool available: <RAW_TOOL_NAME></tool_use_error>`, do not enter
  Memory permission policy, nor execution tools.
- Only currently registered `Read`, `Grep`, `Glob` is allowed; missing tools are not registered for Memory.
- Allow read-only Bash. Select the syntax according to the shell actually executed by the Memory Agent: when executed through cmd.exe (`cmd`, including 2026-11-17)
  Fallback when Windows cannot find Git Bash; compatible with old Windows `legacy-shell`) follows the same CMD read-only policy as foreground; the rest (`posix` / `git-bash` / uninitialized,
  and `legacy-shell` which falls back to `/bin/sh` on POSIX) press Bash AST. POSIX `legacy-shell` is different from foreground
  (Foreground does not make it read-only), this is intended to maintain the Memory behavior before the repair: `/bin/sh` also treats `#` as a comment, and the following CMD bypass does not work.
- Allow `.md` Write/Edit in the project Memory root that does not contain existing sensitive path segments.
- Allow `rm` `.md` within project Memory root, non-recursive, without glob/redirect/env. This can only be proven using Bash AST,
  Will not be released when executed by cmd.exe.
- Deny MCP, Agent, network access, and workspace mutations.

Memory Agent is a background process that does not allow users to perceive: the executor is executed in yolo, the permission broker is always rejected, and approval is not blocked;
The above strategy is the only gate, with only release and rejection. If it cannot be judged, reject it. Rejection will only return to the Memory model without any prompt in the user interface.
Policy and executor read the same shell selection: `captureProjectMemoryAgentContext` captures the session's `bashShellSelection`,
Both decision and execution use this snapshot. Reason (ZP-20261103-14): Originally, Bash AST was used directly to determine read-only, and the session shell was CMD.
`type # & python x.py` has only `type` left in Bash, but cmd.exe will execute the command after `&`, which is equivalent to executing arbitrary commands in the background, bypassing approval.

The rejection result will be used as tool result to enter the next round of Memory Agent provider request, so the text is also a frozen contract:

- Bash rejects: `Only read-only shell commands and rm with all paths inside <MEMORY_ROOT> are permitted in this context (ls, find, grep, cat, stat, wc, head, tail, and similar)`.
- Denied by other registered tools: `only Read, Grep, Glob, read-only Bash, and Edit/Write within <MEMORY_ROOT> are allowed`.

This policy does not catch-up register Read or other missing tools. Extraction performs up to 5 model turns; the 5th response
The tool calls are still executed, but the 6th model request is no longer initiated. Refresh runtime headers before each provider attempt.
No retry on failure.

Memory Agent (Extraction and Dream) does not write a separate semantics of "tool result → next request" and shares the single-step kernel with Main:

```text
entries ── Rendering (Main is the same renderer) ──> Request ──> Model ──> Scheduling execution (Main is the same schedule) ──> Settlement (Main is the same function) ──┐
   ^                                                                                                          │
   └──────────────────────────────── Add assistant, tool result, batch attachment ────────────────────────────────────────────────────────
```

- Cyclic maintenance of entries: initially Main's provider entries plus prompt, then assistant entries and these tools' entries are added
  entries. Each round uses Main's renderer to generate requests from entries (MCS, merge tool_result, ToolSearch exposure,
  cache control), so the shape of the Memory request is the same as Main; the first round of requests is the same as the original byte by byte.
- Allowed tool calls are executed according to Main's schedule: `concurrentSafe`'s parallel execution, Write/Edit, etc. are executed sequentially.
  Calls rejected by the policy do not enter the schedule, and the rejection result is written directly.
- A batch of tool results are generated by the same function in Main entries: one tool result for each result, followed by the tool Hook context and
  Batch notifications declared by the tool (e.g. `read_truncation_notice` for the Read section view). Memory's executor is not configured
  hooks, so there are actually only batch prompts.
- Memory does not persist, does not send events, and does not run Main's orchestration (announcement, compaction, steward, Stop hook).

The no-op response to prompt is literally `Nothing to save.`. The scheduler does not parse this text to derive additional state.

After PixCode closes a single session, app-server continues to host other sessions. Session close does not mean that the process exits.
You cannot drain Extraction just when the process is about to exit. Therefore, session close must first terminate the Extraction life cycle of the runtime and then release the session resources:

```text
session close
  |
  v
beginShutdown
  |- Reject subsequent schedule
  |- discard latest pending
  `- abort currently running Extraction
            |
            v
bounded drain waiting to be canceled
            |
            v
Close browser/execution/MCP/session store
```

- The same abort signal runs through snapshot acquisition, manifest scan, Memory Agent loop, model request and
  tool executor; must not start the next round of model requests or execute a new Memory tool after close.
- abort does not advance the Extraction cursor; one-running + latest-pending, success/no-op/skip during normal operation
  Cursor semantics remain unchanged.
- The 60 seconds of drain are only reserved as the upper bound for closing non-cooperative I/O, not the grace period before close that allows the background model to continue running;
  Provider requests already in flight may have generated usage, but their late results must be discarded and cannot continue with tool or subsequent model rounds.
- No general background task cancellation framework, persistent recovery, retry or new protocol/UI state added.

## 7. Dream and `memory_update`

### 7.1 Trigger

- The current product link does not automatically trigger Dream, and a successful Main turn only schedules Extraction. builtin command registry
  Without `/dream`, there are no new command entries for PixCode CLI, Desktop, mobile and shared protocol.
- Dream handler, lock, prompt, restricted execution and `memory_update` are reserved, waiting for the project to be determined by the product side
  transcript After isolating the form, access the trigger point; no temporary entrance or alternative command will be added in this round.
- Preserve gate semantics in the handler: scan at most once every 10 minutes; at least Dream since the last success
  24 hours; the current project has at least 5 excluding the current session, and the actual transcript file mtime is later than the last time
  Main-equivalent sessions of consolidation.
- gate and prompt use the same set of actual transcript session ids, and do not use SessionStore `updated` time substitution
  transcript mtime.
- The handler is returned directly in the remote workspace. remote is determined by bootstrap through semantic runtime dependency
  Inject, and read the current `workspaceIdentity` when calling; core does not copy the remote identity parsing rules, after resume
  Startup snapshots are also not used.

Project session ownership is determined by the workspace identity of SessionStore. model-io writer and Dream use
The same `modelIoDir` derived from `storage.dir` (`debug` for development, `rollout` for other environments);
Dream only references the existing transcript/model-io corresponding to the selected durable sessions and does not build a second transcript DB.
Nor fallback scanning fixed `~/.pixcode/cli/debug|rollout`. Currently `modelIoDir` is still the PixCode product-level directory,
Therefore, the handler must not be connected back to the automatic turn link before the project transcript isolation plan is determined.

### 7.2 Lock and Run

```text
Dream handler gate
  |
  v
read <memoryRoot>/.consolidate-lock
  +-- mtime < 1h and PID alive --------------------------> skip
  `-- can be taken over
        |
        | write current PID + read-back ownership
        v
full Main context + real tools + exact Dream prompt
        |
        | restricted execution policy, up to 50 turns
        v
success ------------------------------------> retain new lock mtime
error/abort ---------------------------> First lock deletion; old lock restores empty content and original mtime
```

Dream reuses Extraction's execution strategy, with a maximum of 50 model turns; tool calls in the 50th response are still executed.
prompt fixedly executes the four stages of orient, signal, consolidate, prune/index, and requires the final `MEMORY.md`
Under 200 lines, ~25KB. Runtime does not implement duplicate detector, automatic rebuild, and snapshot according to the prompt.
or file rollback.

The only mutation observer allowed by Dream only records the Memory Write/Edit and Narrow operations in this Dream tool-use.
`rm` target path. Logging occurs when tool-use enters an execution boundary and is therefore not conditional on success; it does not extend to
foreground, Extraction or general shell analysis.

### 7.3 `memory_update`

Dream's `filesTouched` appends a pending update when it is not empty:

```text
Dream filesTouched
  |
  v
pending memory_update
  |
  v
next Main attachment collection
  +-- consume and clear once
  +-- invalidate matching Recall/read-state path
  `-- emit exact provider-visible memory_update MCS
```

Only Dream produces `memory_update`. Foreground writing and Extraction do not produce this attachment. Even if it carries
The next provider request for update fails and is not re-injected.

## 8. Custom Agent Persistent Memory

`AgentProfile.memory` is a strict enumeration:

```ts
type AgentMemoryScope = "user" | "project" | "local";
```

The value after YAML parsing must match exactly, without trim or coerce. Illegal values ​​are recorded in profile diagnostic and ignored.
Memory field; other fields of profile continue to be valid.

The agent key just uses `/[^a-zA-Z0-9_-]/g` without the Unicode flag for each unmatched UTF-16 code unit
Replace with `-`, no additional slug rules; the empty result is `unknown`. scope path:

| scope     | PixCode root                                           |
| --------- | ---------------------------------------------------- |
| `user`    | `<storage.dir>/agent-memory/<agent-key>/`            |
| `project` | `<workspace>/.pixcode/agent-memory/<agent-key>/`       |
| `local`   | `<workspace>/.pixcode/agent-memory-local/<agent-key>/` |

The project/local root is resolved according to the workspace when the child is actually started, and cannot be fixed as the app startup cwd.
Main Agent Memory, Recall, Extraction and Dream do not share these directories.

When Memory takes effect, the child system block injects the frozen `# Persistent Agent Memory` prompt and corresponding scope
suffix. Read the root's `MEMORY.md`:

- Use frozen exact empty text when the file does not exist or is empty.
- Up to the first 200 lines or 25,000 JavaScript characters when non-empty, using frozen truncation warning.

When profile explicitly declares `tools`, the missing Write and Edit are filled in sequentially while maintaining the original order, and then applied
profile's own `disallowedTools`. Read must not be added and global disallowedTools should not be used. When `tools` is not defined
Do not override the default tool collection.

When `features.memory=false` or `use=false` is set, no custom root will be created, prompt will not be injected, and tools will not be added.
Not supported private/team scope.

## 9. Provider-visible contract

The following must be frozen in semantically named fixtures and accepted verbatim on the Anthropic Messages final request:

- `main-memory-default-index.md`
- `main-memory-semantic-recall.md`
- `main-memory-index.md`
- `selector-request.json`
- `recalled-memory.md`
- `extraction-prompt.md`
- `dream-prompt.md`
- `memory-update.md`
- `custom-agent-memory.md` and `custom-agent-scope-guidance.json`

Fixture metadata records at least provider route, model, beta and sample time.
The test only allows normalized running values ​​such as root, cwd, session id, PID, mtime and current time; Memory copy, role,
message/block order,cache-control,schema,max tokens and tool projection No vague comparison is allowed.

Semantic fixtures are the only golden option for provider-visible text. The original trajectory is only used as source proof and is not in testing
Define a second expected text; Core, adapter, CLI E2E and WDIO must consume the same fixture and only prove separately
generator, final wire, runtime composition, and cross-process links.

The acceptance evidence is combined in two layers, and no new production capture logic is added: Core runtime test freeze implementation is actually generated
`ModelTextRequest`; adapter test using real `AiSdkModelAdapter` with native Anthropic Messages
The endpoint captures the final HTTP body. Main/selector retains another real network trace. Any layer of text, role,
Sequence, cache-control, MCS beta, schema, or tool projection drift can cause tests to fail.

The internal source code, type, fixture helper and test names of the Memory domain are named using PixCode semantics and cannot be named with external product names or
Name the specific model. provider adapter tests and provider-visible contract fixtures can use real providers
with the model value, but the Memory internal type, variable, function, or helper must not be named after it. The minimal extension of a model port is:

```ts
interface ModelTextRequest {
  responseJsonSchema?: JsonSchema;
}

interface AgentProfile {
  memory?: "user" | "project" | "local";
}

interface CreateModelAdapterOptions {
  modelIoDir?: string;
}
```

`responseJsonSchema` only works on non-streaming `generateText`; the adapter restores the provider object output to the existing
text result. Anthropic transport uses native `output_config.format` when receiving explicit schema to avoid Lite
The model ID degrades to JSON tool after missing the SDK static capability table; the selector is restored at the existing compatibility fetch boundary
The two user messages of manifest/query are merged by the SDK. The former only hits non-streaming explicit schema, the latter only hits
The exact schema and text boundaries of the selector; normal generate and stream request are unchanged. No modification is allowed
`@pixcode/protocol`.

The following known dynamic system prompt differences are only registered and are not modified in this function:

- Missing `Additional working directories: <WORKSPACE>`.
- OS behavior `darwin 24.3.0 arm64`, baseline is `Darwin 24.3.0`.
- The current model description line is different from the baseline model description line.
- Missing `Assistant knowledge cutoff is January 2026.`.

Tools that PixCode does not currently have are also clear tool-inventory differences; no new Read or
Other tools. Beyond these explicit differences and dynamic values, Memory provider-visible content must be consistent.

## 10. Acceptance

Must cover:

| scope                   | scene                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Config/root | Settings default/persistence; new/cold resume reread; active/child inheritance; enabled/use; local/remote identity; resume recalculation; old root does not read; mkdir failure |
| Retrieval branch | `false -> default-index`, `true -> semantic-recall`; pointer/index and Selector/Recall are mutually exclusive; the original boolean is only defined once |
| Main prompt/index | Two Main prompt exact fixtures; default branch non-empty `MEMORY.md` exact request user-context source; any non-empty instruction source (including `MEMORY.md`) causes `context_prefix` to render the instruction preamble once; leading frontmatter/top-level HTML comment cleaning; missing/empty/unreadable no injection; semantic branches skip before reading; 200 lines/25,000 Character truncation; disk original text read-state and partial mark; no refresh during operation, cold recovery and addition of increments when changes occur after compaction (posted announcements are not overwritten), new session reread; four types of Main tasks; three types of child exclusions |
| Permission/file write | root containment; lowercase `.md`; sensitive segment; Write/Edit allow/deny; when originSessionId is missing, `node_type: memory` will be added at the same time, and files with non-empty origin will be retained as they are; Bash remains unchanged |
| Recall default branch | Keep pointer/index; Main turn does not scan, do not send Selector, do not inject `relevant_memory` |
| Recall semantic branch | No pointer/index; branch-aware lifecycle covers prefetch, complete tool batch post-consume, recursive scan, selector schema, order/duplicate, text limit, stale and 61,440 gate; does not increase Runtime override |
| Extraction | success/error/abort; direct write; independent 3-word block; cursor; same-boundary snapshot; no cancellation after Rewind; running+latest; 5th turn; header refresh; session close rejects new scheduling, discards pending, abort running and bounded drain; remote workspace is scheduled as usual; Bash is determined by session shell snapshot: when executed by cmd.exe (cmd / Windows legacy-shell) `type # & ...`, `rm <root>/a.md` are rejected, CMD read-only commands are allowed; posix / git-bash / POSIX legacy-shell behavior remains unchanged (policy single test), snapshots are transferred to the policy and the rejected commands do not reach the execution end (runtime use case) |
| Headless Extraction | `-p/--prompt` and `--target` are injected internally `extractionEnabled=false`; Main prompt/index/Recall remains; no Extraction snapshot is read, no scheduler is created, no Extraction request is sent, no cursor is advanced, and no Memory file is written; the default behavior of TUI/app-server remains unchanged |
| Dream | No active trigger; handler's 24h/5 transcript mtimes/10m gate; lock; 50th turn; filesTouched; one-shot memory_update; `/dream` is Unknown command |
| Custom agent | exact enum; three scope; agent key; empty/truncated index; Write/Edit augmentation; Read intentional diff; disallowedTools |
| Settings viewer | Turns off by default and does not send catalog requests; Desktop local profile catalog; empty catalog filtering; stable sorting; symlink/traversal rejection; workspace switching; virtual `MEMORY.md` parent node; missing index; original text; 5 MiB single file preview limit; English fact quantity singular and plural; explicit refresh; view does not send model requests, does not write files; Web Remote / Mobile only displays local viewing prompts and zero catalog calls |
| Upstream and downstream | generateText structured output; stream remains unchanged; Settings only enters Agent through runtime-preference Boolean value; viewer only reads local disk through Desktop local Host Memory service; desktop continuous/mobile replayable does not transmit Memory text; remote schedules Extraction as usual, Dream handler skips |

Each implementation Phase must first update this article or the corresponding fixture, then add failed tests, implement minimum behavior, run focused tests and do
scope review. Finally, CLI workspace typecheck/lint, warehouse-level `pnpm typecheck`, `pnpm lint` must be executed.
and `git diff --check`.

### 10.1 E2E and trajectory acceptance boundaries

End-to-end acceptance of Memory uses isolated temporary workspace, temporary storage and local scripted provider, which must be started from
The real `createPixCodeApp` entry runs and saves the provider request trajectory. E2E does not replace the
focused tests; it proves that the rules have been combined correctly in a real runtime link.

Official E2E must cover:

1. Main Memory prompt appears in every Memory-enabled Main provider request, and retains the default branch
   `MEMORY.md` pointer copy; session is not empty when initialized. `MEMORY.md` will also use exact request
   The user-context source enters the `context_prefix` announcement at the beginning, and does not rewrite it thereafter (incremental announcements are appended when the content changes after cold recovery and compaction). The non-empty
   Even if the source itself does not have AGENTS.md, it will cause `context_prefix` to render the instruction preamble once.
2. Memory-enabled Main turn does not send Selector provider request, nor inject `relevant_memory`; index consumption
   Does not rely on Selector.
3. Subsequent successful Main turn without direct Memory write will fire-and-forget Extraction; the evidence of normal completion is in the test
   After explicitly draining, observe the trajectory and actual Memory file, and you can no longer wait for it to complete by session close.
4. Extraction newly written facts contain fixed `metadata.node_type: memory` and retain the original
   `metadata.originSessionId`, and press Main prompt to update
   `MEMORY.md` pointer; subsequent new sessions consume this pointer directly from the request user-context source of the default branch.
   And no Selector request is made for it. Indexes are not hot-reloaded within the same initialized session.
5. The custom agent that declares persistent Memory obtains the corresponding prompt, Write/Edit projection and independent root;
   Child writing also completes `node_type: memory` and `originSessionId`.
6. After closing Memory in Settings, the current Session retains its original value; create a new Session provider
   request does not contain Main/custom Memory prompt, does not send selector/Extraction request, and does not create
   project/custom Memory root. By default prompt always sends the `# Memory, notes and feedback` segment
   (See `../loop/system-prompt-contract.md`), it has nothing to do with the Memory switch and does not count the Memory prompt. After restarting, create a new Session and restore the Memory. No need to hot update existing ones.
   Runtime.
7. Close the session when the Extraction provider request has been started but has not yet returned: close is completed within a short budget,
   The running request receives abort, the latest pending is discarded, and the late tool-use response cannot write files or trigger
   The next round of model requests; the Main turn completed after close cannot be scheduled for Extraction.
8. The Memory module of Settings does not read the catalog when the Desktop switch is turned off; after it is turned on, it displays two files from the isolation profile.
   Local workspace, virtual `MEMORY.md` parent node and original Markdown, reflect new files after manual refresh, after closing
   The file remains. Web Remote / Mobile only displays the switch and local desktop viewing prompts, and does not call the catalog. Execute only
   The number of provider requests must remain constant when viewing actions.
9. When the headless Runtime is Memory enabled and there is a non-empty `MEMORY.md`, the Main request still satisfies the current active
   retrieval branch of provider-visible contract; explicit drain back trajectory None Extraction request,
   The Project Memory file remains unchanged. CLI unit test proves that `-p/--prompt` and `--target` are injected into gate and TUI respectively
   No injection; assertions are expressed according to `main` / `extraction` categories, and Selectors that allow asynchronous start or cancellation are not included in fixed scenarios
   total. This case does not replicate Desktop/Mobile window testing.

Each run outputs the original provider capture, classified by `main | extraction | custom_agent`
trajectory, file results, and assertion summary. Assert using stable text markers and real request fields, not sleep, request
Serial number or model natural language judgment link.

The following combinations do not extend to the new black box E2E:

- Dream currently does not have a product trigger entry; it continues to be covered by handler/runtime integration test gate, lock, 50-turn,
  filesTouched and one-shot `memory_update`, overriding the final provider body by adapter test. Not for testing
  Added `/dream`, auto Dream or internal protocol entries.
- Complete equivalence classes for three custom-agent scopes, task types, root/symlink/truncation/concurrency/errors continued by focused
  tests coverage; E2E only selects a representative path to prove the true combination.
- Anthropic Messages' field-by-field wire contract continues to be covered by the local Messages endpoint adapter test;
  Deterministic Runtime E2E uses local providers and does not rely on real network or online model availability.
- Desktop Settings adds a local read-only Memory viewer, but does not add an Agent protocol field; Web Remote / Mobile
  Only switches and local viewing prompts are retained, and no file viewer or remote host aggregation is expanded. Desktop still retains an Electron WDIO combination test, from the real
  Composer sends a message and uses provider capture, CLI Memory file and timeline final state to jointly prove that there is a cross-process
  The link is not cut off in Memory; the viewer uses a Settings case without provider request to prove read-only projection:

```text
Electron composer
      |
      v
Renderer -> Host -> stdio -> CLI Runtime -> Main provider request
                              |
                              +----------> Extraction -> Memory file
```

This WDIO only verifies the cross-process combination and does not sink the Memory text or background status to the Renderer/Host, nor does it repeat
All boundary permutations of focused tests. session close cancellation belongs to the CLI Runtime life cycle and has no observable
Memory UI state; headless using real `createPixCodeApp`, blocking local provider and real `app.close()`
E2E coverage no longer copies a WDIO case that can only indirectly infer the cancellation result.

## 11. Identify non-goals

Not implemented in this round:

- Customize `memory.rootDir`, and migrate, delete or double read old MVP data.
- `memory.write`, read-only Memory or capability status.
- Read tool complement or Read special authorization.
- CLI/Desktop/mobile `/dream`, `/memory` command or Agent Memory body/background state protocol.
- Expose the `--no-memory` flag, completely close Main Memory/Recall/custom-agent Memory, or remotely reopen it
  The rollout gate of headless Extraction.
- Edit, delete, search, export, open directory, remote host aggregation, custom-agent memory in Settings viewer
  or external `storage.dir` found.
- Automatic Dream trigger, `memory.autoDream` configuration or temporary replacement entry.
- `/memory list/show/status/doctor/open` and other alternative commands.
- Keywords Recall fallback, selector timeout or generic retry.
- foreground mutation observer, secret/PII scanner, prompt-injection classifier.
- Repository, manifest cache service, jobs.sqlite or persistent cursor.
- transaction, snapshot, rollback, CAS, lease or general budget framework.
- private/team scope, synchronization, conflict merge, provenance or distillation.
- New telemetry, SLO or grayscale system.
- Four non-Memory dynamic system prompt differences.
