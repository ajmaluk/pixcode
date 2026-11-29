# Visualize. Skills. CLI Load Borders

## Behaviour

Internal `visualize@pixcode-plugins-official` Provide interactive views within the dialogue, with no general terminals corresponding to the host. The plugin retains an inline, which is closed by default. When the old configuration is read for the first time after the upgrade, the saved visualize enabled value will be aligned to `false`, and write to the same profile `plugins.visualizeDefaultOffMigrated: true`. The source of the old value cannot be distinguished, so the migration covers both the default opening and the manual opening of the past. After the migration is completed, the user can re-open and the new value will be retained for subsequent start-up.

```text
Read user/project configuration → Not yet migrated and has old switch → Reread within file lock → Atomic save false + completion flag
                   → write/lock failed → warn + memory of this layer is closed → continue merging and starting
                   → Migrated → Inherit saved value
User reopens → same file lock → atomic save true + completion mark → subsequent startups remain open
```

The configuration file is the only data source for switches and migration tags without adding UI switches or stand-alone libraries. The migration process only handles the user, ancestral and visible project configurations of this load; Unopened items migrate on first reading without scanning disks. No configuration of the old switch does not rewrite, using the default close; Switches write to the entry to complete the tag at the same time, so that the new user does not turn on for the first time and is closed as an old configuration. The different configuration layers move individually, with the original workspace > user priority unchanged. The co-location, re-opening and other configurations are written in the common file locks, rereading inside the locks, migration tags and switches together with the atom landing disk; Migration does not record success when writing to or locking the file failed, and only output a warn containing configuration paths and error codes; This load considers the failed configuration layer 's visualize as closed, then joins the original priority merge, without blocking App assembly and plugins, skills queries. Reopened configuration and upper layer CLI Coverage is still in effect; Next time you load the disk, you try to migrate again. Configure source reading and discovery only once; There is no direct consolidation of items to be moved, and the document is reviewed only within the lock of the document to be moved, and the layer is updated using the switch observed in the lock. Configure the diagnostics to export only once at the final merge entry. The migration is completed before the plugin is discovered and a new/ cold recovery session assembly is created, with the same entry point for desktops, mobile phones and remote co-executors. Rund sessions remain valid at the original time of reloading, without rewriting historical tips, rendering capacity or control status.

Not `--stdio` Entry (%2)TUI,`-p` / `--prompt` / `--target`,`skills list/inspect`) Default not to inject the skill roots of the plugin, the catalogue of available model skills and Skill The text is loaded using the same discovery. Even... `-p` Use `--surface desktop` Simulation appearances do not automatically enable the skill.

`--stdio` protocol entry is visible when creating App and scan draft skills directories `includeVisualize: true`. This is the Bootstream internal assembly option and is not a user configuration, environment variable or protocol request field; The default is closed. It is independent of the Desktop context status greyscale and only allows the protocol end to load the enabled plugin and does not automatically open it. The user disables plugins, disables skills or unmounts embedded plugins, and does not allow this option to overwrite the user configuration.

## Single Discovery Chain

```text
Normal CLI ── includeVisualize Default ──┐
                                    ├─Official plug-in skill root filtering → Skill discovery/Skill loading
Protocol host ─ includeVisualize=true ───┘ ├─ Main session directory
                                                           └─ workflow child inheritance
Agreement draft directory ─ includeVisualize=true → same filter rule → reference directory
```

Only filters with official plugins, retaining other plugins and user/project-defined skills. (a) The plugin market catalogue, cache seed, installation records remain unchanged; `plugins list` The plugin can still be managed. Filtering to start the parse plugin skill root with the same results as workworkworkchild; Normal subagent continues to inherit the parent session skills port. Restoring the session will also reassemble at the current start-up entrance.

Desktop Local and Attached SSH/WSL/Docker Workspace continues the stdio protocol; Cell phone. `/remote` Repeat the same shared host. This change doesn't change the workspace nature, owner/lease, queue, flow of events, snapshot or restore logic; The desktop remains unchanged from the cell phone replayable border.

## Authentication

- When the default/obviously closed, the official skills directory does not have an built-in visualize, which is reported to be non-existent by name and qualifying name.
- The protocol entry does not detect skills and does not inject Gen UI context when the plugin is closed by default; Full skills can be found and read when visible enablers are enabled.
- Other built-in skills remain available when the main session starts and workworkwork child shares filtered root.
- Save the app assembly and draft directories of the protocol when plugins are enabled; The skills of the same name are not affected by ordinary projects.
- Build Actual CLI Validation of nonstdio list/inspect and stdio skills catalogue request.
- No changes to Renderer interactive and protocol scheme; Use it. CLI/Protocol integration validates loading borders without adding UI E2E.
- User-level, project-level prior to upgrade `true` Both closed once; Reload and launch after restarting will not close again.
- The missing configuration does not create the file and moves to keep other plugins and unknown fields; Writing failed without creating a finish mark.

- The skills found under the read-only project catalogue have been successful, the visualize has been closed and the original document remains unchanged; The lock is overtime and atoms are downgraded as they fail to write.
- The downgrading affects only failed configuration layers; High-priority profile configured and CLI Coverage remains effective.
- Each profile file is loaded only once without migration and only once is recorded for each call for a diagnostic.
