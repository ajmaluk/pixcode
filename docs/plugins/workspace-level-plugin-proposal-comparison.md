# Workspace-level Plugin Proposal Comparison

> Status: Superseded proposals, final decision recorded
> Date: 2026-08-17
> Baseline: `origin/staging` at `c707c9576c`

## 1. Final decision

Previously, both Proposal A and Proposal B placed workspace assignments outside the project directory. That shared premise was overridden by a product decision:

```text
Rejected:
~/.pixcode/cli/plugins/assignments/workspaces/<hash>.json

Adopted:
<workspace>/.pixcode/config.json
```

The final design is not a compromise between the two earlier proposals. It treats the project config file as authoritative, converges on a two-level User/Workspace model per product decision, and opens up Workspace runtime config:

```text
Workspace config
  = shared Plugin declaration + options/credentials/secrets

target Host user storage
  = package/cache/user options/credentials/data
```

See the full contract in [Workspace-level Plugin Architecture](./workspace-level-plugin-architecture.md).

## 2. Historical proposals

| Proposal   | Historical shape                                                          | Useful analysis retained                                                                            | Rejected core                                                      |
| ---------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Proposal A | Host package store + user/workspace assignment store + effective resolver | Package and project enablement declarations must be separate; target Host authority; Session freeze | External assignment authority, workspace data, assignment APIs/GC  |
| Proposal B | CLI-owned workspace state overlay + shared package/cache                  | Cold resume recreates App; legacy `scope=workspace` lacked a workspace key                          | External workspace state, ownership overlay, sync/migration design |

Both proposals still provide valid diagnostics of the current codebase:

- Installed records and package cache are Host user-level state;
- `scope=workspace` previously lacked runtime isolation;
- Plugin capabilities freeze at App construction time;
- Authority for local/remote Plugin runtime lives on the target Agent Host;
- Mobile `/remote` should reuse the shared Host.

However, these facts do not require introducing an assignment store.

## 3. Why the project file is authoritative

| Dimension                 | External assignment file                   | Project config with open PixCode policy                                                       |
| ------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Team sharing              | Each user rebuilds manually                | Trackable in Git                                                                              |
| Discoverability           | State hidden in user-dir hash files        | Explicitly declared in repo                                                                   |
| `checkout`/`branch`       | Easily leaves stale assignments behind     | Switches with Git content                                                                     |
| Scope override            | Requires custom assignment schema          | Reuses User/Workspace scope, consistent with Skill/Command                                    |
| Missing-package behavior  | Assignments easily entangle with inventory | Declaration preserved, package shown as missing                                               |
| Security                  | Avoids repo but cannot be shared           | No Workspace trust / Plugin MCP approval; retains schema/path validation and output redaction |
| Implementation complexity | New persistence/API/GC/migration           | Extends existing config loader/merger and sensitive option writes                             |

The adopted open activation pipeline:

```text
repo declaration
      |
      v
installed package check
      |
      v
runtime activation
```

## 4. Adopted configuration

| Concern                       | PixCode                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| Workspace project config      | `.pixcode/config.json`                                                                    |
| Local scope                   | Not adopted; no Local config file                                                         |
| Enablement declaration        | `plugins.enabledPlugins`                                                                  |
| Extra Marketplaces            | `plugins.extraKnownMarketplaces` (User/Host only; Workspace does not support Marketplace) |
| Plugin options                | `plugins.options` fully open for User/Workspace, including sensitive values               |
| Project Plugin directory      | `.pixcode/plugins` or Workspace `plugins.dirs`, no Workspace trust                        |
| Plugin MCP                    | Enters runtime directly like Hook/Skill/Command/Agent, no separate approval               |
| Per-user Plugin install/cache | target Host `~/.pixcode/cli/plugins`                                                      |

Reuses PixCode's existing config filename to avoid dual authority between `.pixcode/settings.json` and `.pixcode/config.json`; security policy is opened per PixCode product decision.

## 5. Explicitly removed design elements

The following are excluded from implementation:

- `assignments/user.json`
- `assignments/workspaces/<hash>.json`
- User direct / workspace direct / override assignment schemas
- Workspace assignment revision, CAS, repair, and version gates
- `plugins/assign`, `plugins/removeAssignment`, `plugins/configureAssignment`
- Assignment ref-count package GC
- Workspace-scoped Plugin data
- Migrating legacy installed records into assignments
- Implicitly copying local assignments/packages when opening a remote workspace

## 6. Retained constraints

- Package/cache/installed inventory belong to the target Agent Host user;
- Workspace config requires no Workspace trust and participates directly in new App runtimes once opened;
- Missing packages in a project declaration are not auto-installed;
- Workspace can inject Plugin options, credentials, and secrets, overriding by option key;
- Sensitive values may be persisted in plaintext, but UI/log/diagnostic/provider capture must redact them;
- Plugin MCP runs directly like other Plugin components without separate approval;
- V1 allows one active version per Plugin ID per Host;
- Resident Apps do not hot-reload; changes take effect on new Session / cold resume;
- Remote reads project files from target `workspacePath`, correlating state via `workspaceIdentity`;
- Each BrowserWindow has one Local Host; remote goes through `RemoteConnectionRegistry`;
- Mobile `/remote` reuses the shared Host.

## 7. Implementation consequence

The main work shifts from "building a new assignment subsystem" to "completing project config scope and sensitive option semantics":

```text
Plugin deep merge
        +
Workspace sensitive option persistence
        +
target Host missing-package UX
        +
startup/catalog common resolver
```

User/Workspace scope, Plugin options deep merge, and sensitive option writes are prerequisites for formal delivery; Local scope and Workspace trust are excluded from Plugin implementation.
