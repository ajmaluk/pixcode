# PixCode Desktop Context

## Status

- This document is the current functional specification for PixCode Desktop output-presentation constraints entering Agent context. Constraints are sent with environment announcements and do not enter the system prompt.
- Desktop context continues to require Agents to output `::code-comment{...}`; Renderer parsing, cards, and Review navigation are specified independently by
  [Assistant Code Comment Cards](../ui/assistant-code-comment-cards.md) and controlled by a default-off canary capability.
- Existing Identity copy about terminal presentation remains unchanged in this phase.

## Feature Summary

| Field               | Conclusion                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| Change layer        | presentation, runtime config                                                                   |
| User entry          | PixCode Desktop local workspaces, Desktop-attached SSH/WSL/Docker workspaces                   |
| Evaluation entry    | `pixcode --surface desktop --prompt <text>`                                                    |
| Authoritative state | `presentationSurface`, derived by Services from trusted host facts and frozen at Agent startup |
| Default             | `terminal`                                                                                     |
| Out of scope        | UI directive parsing, protocol schema, telemetry, provider `sourceTitle`, V4 delivery/recovery |

## Context Section Contract

The Desktop surface uses an independent `buildDesktopContextSection()` and follows this metadata:

```text
name: PixCode Desktop Context
source: desktop_context
injectionTarget: meta_user
cacheHint: dynamic
```

Like `env_info`, `desktop_context` is declared by the runtime: the builder retains the section only as a switch and usage statistics,
placing it neither in system nor generating meta user attachments. The body is sent by environment announcements; rules are in the next section.

`### Interactive views` and the session visualization directory inject only when the official visualize plugin is effectively enabled and the host provides an output directory.
The App assembly-time plugin resolution result is reused directly; after disabling or uninstalling, the whole Gen UI description is not injected, nor is "unavailable" substitute copy.
Files & URLs and Inline Code Comments remain unchanged. See `docs/specs/gen-ui-output-directory.md`.

This change controls only newly added model context and modifies no skill, rendering, sandbox, or existing control state-return behavior.
Enable/disable follows plugin runtime assembly timing: new or reassembled sessions read current configuration without new mid-run hot switching; historical prompts are not cleaned.

```text
Existing plugin configuration -> post-App-assembly effective enablement -> whether to retain the Gen UI output root directory
                                      -> whether the environment announcement carries the directory and Interactive views
```

Body text when enabled with a directory:

```text
# PixCode Desktop Context

### Interactive views
- This Desktop host supports Gen UI: …
- Widget modelContent may accompany a user input in <untrusted_gen_ui_state>. …

### Files & URLs
- Return local web URLs as Markdown links (e.g., [label](http://127.0.0.1:8080)).
- File should be an absolute path or include the workspace folder segment so it can be resolved relative to the workspace.
- Unless otherwise specified, return local file references as Markdown links (e.g., [name.md](/absolute/path/to/name.md)).

### Inline Code Comments
- Use the ::code-comment{...} directive when you need to attach feedback directly to specific code lines.
- Emit one directive per inline comment; emit none when there are no actionable inline comments.
- Required attributes: title (short label), body (one-paragraph explanation), file (path to the file).
- Optional attributes: start, end (1-based line numbers), priority (0-3).
- file should be an absolute path or include the workspace folder segment so it can be resolved relative to the workspace.
- Keep line ranges tight; end defaults to start.
- Example: ::code-comment{title="[P2] Off-by-one" body="Loop iterates past the end when length is 0." file="/path/to/foo.ts" start=10 end=11 priority=2}
```

## Position in Environment Announcements

```text
system        CLI Prefix / Agent Identity / Dynamic Behavior / Session Guidance / …   <- excludes the Desktop section
first user    # Environment
              You have been invoked in the following environment:
               - …
               - Visualization directory for this session: <path>   <- when a Gen UI directory exists
               - …
              (blank line)
              # PixCode Desktop Context                                  <- pixcode_desktop only
              …
```

Reason: presentation surface and server canary are process-level facts, while the Gen UI directory changes with sessions; system is frozen by prompt snapshots until compaction,
and snapshots compare only models. With the Desktop section in system, canary flips between two startups, or sessions recovering on terminal,
would still send the old Desktop section from the snapshot. Placed in environment announcements, changes append as environment updates with already-sent prefixes unchanged:

| Previous announcement Desktop form              | Current form          | Appended content                                                                                      |
| ----------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------- |
| None (including old metadata without the field) | With / without Gen UI | The whole PixCode Desktop Context section (current wording; Interactive views omitted without Gen UI) |
| With Gen UI / without Gen UI                    | The other             | The whole PixCode Desktop Context section (current wording; Interactive views omitted without Gen UI) |
| With Gen UI / without Gen UI                    | None                  | `The PixCode Desktop Context above no longer applies: this session is not shown in PixCode Desktop.`  |

When only the Desktop section changes, the update is that text without a `# Environment update` title; when environment entries change simultaneously,
the text follows the entries with a blank line between. Changing only the Gen UI directory (fork) leaves the form unchanged and appends only the directory line.
When recovering previously enabled sessions, existing environment deltas may still send one directory revocation (`none`) without reinjecting Gen UI usage instructions.

`customSystemPrompt` replaces the default system prompt system, so Desktop context is not injected; workflow sub-agents and
subagents also do not inject it. Their environment announcements carry no Desktop section.

## Surface and Startup Path

Internal type:

```ts
type PresentationSurface = "terminal" | "pixcode_desktop";
```

Real Desktop does not require callers to explicitly assemble CLI parameters. Services derive the presentation surface from existing host facts, and
`PixCodeAgentProcessManager` uniformly appends CLI parameters; CLI evaluation still uses the public parameter entry:

```text
Desktop Local Host
  └─ agentTelemetry.runtimeSurface=desktop_local_host ─────┐
                                                           ├─> Services internally derive desktop
Desktop-attached Remote Host                               │            |
  └─ serviceAuthorityMode=desktop-attached-remote ─────────┘            v
                                                    app-server --stdio --surface desktop
                                                                       |
pixcode --surface desktop --prompt ... -> CLI parameter parsing ───────+
                                                                       |
                                                                       v
                                                    presentationSurface=pixcode_desktop
                                                                       |
                                                                       v
                                              AgentRuntimeConfig -> ContextBuilderConfig
```

Remote Desktop Host integration evidence must run through the following assembly chain, not merely assert the authority parser or surface helper separately:

```text
remote connect command
  -> PIXCODE_SERVICE_AUTHORITY_MODE=desktop-attached-remote
  -> entry-stdio bootstrap
  -> createLocalServices(serviceAuthorityMode)
  -> PixCodeAgentProcessManager command resolver context
  -> app-server --stdio --surface desktop
  -> protocol runtime presentationSurface=pixcode_desktop
```

Ordinary `pixcode --prompt`, TUI, HTTP server, or manually executed `pixcode app-server --stdio` default to `terminal`.
`--surface` is allowed only for `--prompt`, `--target`, `app-server`, and `agent-server`; supported values are
`terminal` and `desktop`.

`--surface desktop` simulates only output-presentation capability and does not modify:

- Provider `sourceTitle`; headless CLI remains `cli`, Protocol/Desktop remains `electron`.
- Telemetry `runtimeSurface`.
- Desktop `desktop-continuous` and phone `web-remote-replayable` delivery/recovery semantics.

## Multi-End and Remote Boundaries

Desktop local workspaces are identified through the existing `agentTelemetry.runtimeSurface=desktop_local_host`, and
Desktop-attached SSH/WSL/Docker workspaces through the existing
`serviceAuthorityMode=desktop-attached-remote`; both use `pixcode_desktop`. Callers no longer pass independent
surface configuration, avoiding presentation policy spreading into Desktop Host and remote server assembly layers.

Phone `/remote` starts no separate Agent but attaches to the desktop window's existing Host/CLI; it sees text generated by the same Agent
while still using `web-remote-replayable`. The Desktop Root and both phone workspace bridge Roots — external relay and token/WebSocket — explicitly enable the canary capability, and the Renderer deterministically projects body text and code-comment cards from the same original row text;
ordinary Web Server entries keep the default off and continue showing raw directives. This UI projection changes no continuous/replayable
delivery boundaries and adds no fields to session snapshots.

This configuration enters neither PixCode Protocol requests nor workspace identity. Remote workspaces still use
`workspaceIdentity?.trim() || workspacePath` for isolation, with `workspacePath` used only for Agent cwd.

## Desktop SP Server Canary

Desktop Main bypass-requests `/api/v1/client/configs` at startup, with later Host creations triggering expiry refresh on a 1-hour TTL,
reading this configuration:

```json
{
  "data": {
    "configs": {
      "desktopContextPrompt": {
        "enabled": true,
        "config_version": "desktop-sp-v1"
      }
    }
  }
}
```

Only successful responses with `code` absent or `0` enter configuration adjudication: issued configurations require `enabled` to be boolean; when
`desktopContextPrompt` is not issued, it is treated as `{enabled:false}`, overwriting old enabled snapshots. Main passes this adjudication snapshot through
`PIXCODE_DESKTOP_CONTEXT_PROMPT_ENABLED=1|0` to the Local Host and along the existing Remote runtime env allowlist
to Desktop-attached remote Hosts; Hosts request no server and re-bucket nothing. When that environment variable is not provided, historical
Host assembly semantics are retained so CLI, ordinary HTTP servers, and existing tests keep running.

Successful results cache in the Desktop Main process for 1 hour, merging simultaneous in-flight requests. A single request waits at most 3 seconds:

```text
Main ready
   |
   +-- request config (bypass, does not block the first Host)
   |       |
   |       +-- success + valid --> cache {enabled, config_version}
   |       |
   |       +-- error/invalid/timeout (>3s)
   |                    |
   |                    +-- has historical success --> reuse the previous snapshot
   |                    +-- no historical success --> {enabled:false}
   |
   +-- Host spawn --> read the snapshot at that time --> inject / do not inject Desktop Context
```

Network failures, response anomalies, and timeouts never block client startup. Successful snapshots are reused only within the current Desktop Main lifecycle;
newly started Hosts read the latest snapshot, and already-started Agents do not dynamically switch presentation surfaces mid-run.

## Acceptance Cases

| Case    | Setup                                                    | Action                                               | Assertions                                                                                                       |
| ------- | -------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| DCTX-01 | Default/terminal ContextBuilder                          | Build context                                        | Does not contain `desktop_context`                                                                               |
| DCTX-02 | `pixcode_desktop` ContextBuilder                         | Build context                                        | Section exactly once, metadata accurate, neither system nor attachments contain the body                         |
| DCTX-03 | `pixcode_desktop` + custom system prompt                 | Build context                                        | Does not contain `desktop_context`                                                                               |
| DCTX-04 | subagent runtime                                         | Build context                                        | Does not contain `desktop_context`                                                                               |
| DCTX-05 | `--surface desktop --prompt`                             | Create App                                           | Runtime config is `pixcode_desktop`, `sourceTitle` unchanged                                                     |
| DCTX-06 | `app-server --stdio --surface desktop`                   | Start protocol runner                                | Each session App injects `pixcode_desktop`                                                                       |
| DCTX-07 | local Desktop runtime fact / attached remote authority   | Create Services and resolve Agent command            | Parameters contain `--surface desktop`                                                                           |
| DCTX-08 | Ordinary HTTP server/manual stdio, no Desktop host facts | Create Services and resolve Agent command            | Desktop surface not auto-added                                                                                   |
| DCTX-09 | Illegal value/unsupported command                        | CLI parameter validation                             | Returns a clear error without starting the App                                                                   |
| DCTX-10 | `entry-stdio` receives `desktop-attached-remote`         | Resolve Agent command through real Services assembly | Authority, resolver surface, and command parameters all remain Desktop                                           |
| DCTX-11 | `pixcode_desktop` runtime, first turn and cold recovery  | Send requests                                        | Environment complete blocks carry the Desktop section; form changes append per the table above, system unchanged |

## Impact Brief

| Rank           | Relationship                                         | Conclusion                                                    |
| -------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| must-inspect   | CLI parser -> Runtime config -> ContextBuilder       | The sole main injection chain for the Desktop section         |
| must-inspect   | Host facts -> Services -> Agent process args         | Reuse trusted host facts to derive the Desktop surface        |
| conditional    | Phone remote -> shared Host/CLI                      | Inherits the same prompt without changing replayable delivery |
| invariant-only | `sourceTitle` / telemetry                            | Unchanged by CLI evaluation parameters                        |
| invariant-only | custom prompt / subagent                             | Default Desktop section not injected                          |
| evidence-only  | Core/CLI/Bootstrap/Services/Server integration tests | Cover local and remote host assembly without adding UI E2E    |

The current codegraph tool is unavailable in this environment; impact scope was checked against the feature graph, current fact documents, direct source callers, and existing tests.
